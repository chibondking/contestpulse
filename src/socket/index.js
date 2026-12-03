const { Server } = require('socket.io');
const viewers = require('../state/viewers');

function initSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: { origin: '*' },
  });

  io.on('connection', (socket) => {
    // Each live page says which page it is (io({ query: { page } })), so
    // GET /api/health can report viewers per page -- see state/viewers.js.
    const page = viewers.join(socket.handshake.query && socket.handshake.query.page);
    console.log(`client connected: ${socket.id} (${page})`);
    socket.on('disconnect', () => {
      viewers.leave(page);
      console.log(`client disconnected: ${socket.id}`);
    });
  });

  return io;
}

module.exports = { initSocket };
