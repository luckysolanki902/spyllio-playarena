import { SCRIBBLE_WORD_COUNT } from '../data/scribble-words';
import type { FastifyInstance } from 'fastify';

export async function healthRoutes(app: FastifyInstance) {
  app.get('/health', async () => {
    return {
      status: 'ok',
      uptime: process.uptime(),
      activePlayers: app.sessionStore.activeCount,
      activeRooms: app.roomStore.activeCount,
    };
  });

  app.get('/meta', async () => {
    return {
      matchVersion: 4,
      games: [
        { id: 'wordle', name: 'Wordle', minPlayers: 1, maxPlayers: 6 },
        { id: 'scribble', name: 'Scribble', minPlayers: 2, maxPlayers: 8, wordCount: SCRIBBLE_WORD_COUNT },
      ],
      totalPlayers: app.sessionStore.activeCount,
    };
  });
}
