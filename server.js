const WebSocket = require('ws');
const http = require('http');

// Tạo HTTP server đơn giản
const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Student Management WebSocket Server\n');
});

// Tạo WebSocket server
const wss = new WebSocket.Server({ server });

// Lưu trữ kết nối
let serverConnection = null;
const students = new Map(); // studentId -> {ws, usermasy, info}

// Khi có kết nối mới
wss.on('connection', (ws) => {
    console.log('📡 New connection');
    
    ws.on('message', (message) => {
        try {
            const data = JSON.parse(message);
            handleMessage(ws, data);
        } catch (error) {
            console.error('❌ Parse error:', error.message);
        }
    });
    
    ws.on('close', () => {
        // Xóa server connection
        if (ws === serverConnection) {
            serverConnection = null;
            console.log('🔴 Server disconnected');
        }
        
        // Xóa học sinh
        for (const [studentId, studentData] of students) {
            if (studentData.ws === ws) {
                students.delete(studentId);
                console.log(`👋 Student disconnected: ${studentId}`);
                
                // Thông báo cho server
                if (serverConnection) {
                    serverConnection.send(JSON.stringify({
                        type: 'student_disconnected',
                        studentId: studentId,
                        usermasy: studentData.usermasy,
                        timestamp: new Date().toISOString()
                    }));
                }
                break;
            }
        }
    });
});

// Xử lý tin nhắn
function handleMessage(ws, data) {
    switch (data.type) {
        case 'register_server':
            serverConnection = ws;
            console.log('✅ Server registered');
            
            // Gửi danh sách học sinh hiện tại
            const studentList = Array.from(students.entries()).map(([id, data]) => ({
                studentId: id,
                usermasy: data.usermasy,
                info: data.info
            }));
            
            ws.send(JSON.stringify({
                type: 'student_list',
                students: studentList,
                count: studentList.length
            }));
            break;
            
        case 'register_student':
            const studentId = data.studentId;
            const usermasy = data.usermasy || 'Unknown';
            
            students.set(studentId, {
                ws: ws,
                usermasy: usermasy,
                info: data.info || {},
                connectedAt: new Date().toISOString()
            });
            
            console.log(`✅ Student registered: ${studentId} (${usermasy})`);
            
            // Thông báo cho server
            if (serverConnection) {
                serverConnection.send(JSON.stringify({
                    type: 'student_connected',
                    studentId: studentId,
                    usermasy: usermasy,
                    info: data.info || {},
                    timestamp: new Date().toISOString()
                }));
            }
            break;
            
        case 'student_heartbeat':
            // Cập nhật thời gian cuối
            const studentData = students.get(data.studentId);
            if (studentData) {
                studentData.lastHeartbeat = new Date().toISOString();
                
                // Forward đến server nếu có
                if (serverConnection) {
                    serverConnection.send(JSON.stringify({
                        type: 'student_heartbeat',
                        studentId: data.studentId,
                        usermasy: studentData.usermasy,
                        timestamp: new Date().toISOString()
                    }));
                }
            }
            break;
            
        case 'server_command':
            // Forward lệnh từ server đến học sinh cụ thể
            const targetStudent = students.get(data.targetStudentId);
            if (targetStudent && targetStudent.ws.readyState === WebSocket.OPEN) {
                targetStudent.ws.send(JSON.stringify(data));
            }
            break;
    }
}

// Khởi động server
const PORT = 3000;
server.listen(PORT, () => {
    console.log(`🚀 WebSocket Server running on ws://localhost:${PORT}`);
    console.log('\n📋 Ready for:');
    console.log('   1. Server (a.py) - GUI application');
    console.log('   2. Students (b.py) - Auto connect on startup');
});

// Dừng server khi nhận Ctrl+C
process.on('SIGINT', () => {
    console.log('\n👋 Shutting down server...');
    wss.close();
    server.close();
    process.exit();
});