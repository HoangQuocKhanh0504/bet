const WebSocket = require('ws');
const http = require('http');

// Tạo HTTP server đơn giản (để health check ping)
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
        // Server GUI ngắt
        if (ws === serverConnection) {
            serverConnection = null;
            console.log('🔴 Server disconnected');
        }

        // Student ngắt
        for (const [studentId, studentData] of students) {
            if (studentData.ws === ws) {
                students.delete(studentId);
                console.log(`👋 Student disconnected: ${studentId}`);

                if (serverConnection) {
                    serverConnection.send(JSON.stringify({
                        type: 'student_disconnected',
                        studentId,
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

            ws.send(JSON.stringify({
                type: 'student_list',
                students: Array.from(students.entries()).map(([id, s]) => ({
                    studentId: id,
                    usermasy: s.usermasy,
                    info: s.info
                })),
                count: students.size
            }));
            break;

        case 'register_student':
            students.set(data.studentId, {
                ws,
                usermasy: data.usermasy || 'Unknown',
                info: data.info || {},
                connectedAt: new Date().toISOString()
            });

            console.log(`✅ Student registered: ${data.studentId}`);

            if (serverConnection) {
                serverConnection.send(JSON.stringify({
                    type: 'student_connected',
                    studentId: data.studentId,
                    usermasy: data.usermasy,
                    info: data.info || {},
                    timestamp: new Date().toISOString()
                }));
            }
            break;

        case 'student_heartbeat':
            const s = students.get(data.studentId);
            if (s && serverConnection) {
                s.lastHeartbeat = new Date().toISOString();
                serverConnection.send(JSON.stringify({
                    type: 'student_heartbeat',
                    studentId: data.studentId,
                    usermasy: s.usermasy,
                    timestamp: new Date().toISOString()
                }));
            }
            break;

        case 'server_command':
            const target = students.get(data.targetStudentId);
            if (target?.ws.readyState === WebSocket.OPEN) {
                target.ws.send(JSON.stringify(data));
            }
            break;
    }
}

// 🚨 QUAN TRỌNG: dùng PORT từ môi trường (health check cần)
const PORT = process.env.PORT || 8000;

server.listen(PORT, () => {
    console.log(`🚀 WebSocket Server running on port ${PORT}`);
    console.log('📋 Ready for server & students');
});

// Dừng server khi Ctrl+C
process.on('SIGINT', () => {
    console.log('\n👋 Shutting down server...');
    wss.close();
    server.close();
    process.exit();
});
