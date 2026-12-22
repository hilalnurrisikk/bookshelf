import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

import { app } from './app';

const PORT = Number(process.env.PORT ?? 4000);
const HOST = process.env.HOST ?? '0.0.0.0';

app.listen(PORT, HOST, () => {
  console.log(`Bookshelf API listening on http://${HOST}:${PORT}`);
  if (process.env.OPENAI_BASE_URL) {
    console.log(
      `AI chat endpoint: ${process.env.OPENAI_BASE_URL.replace(/\/+$/, '')}/chat/completions (model: ${process.env.OPENAI_CHAT_MODEL || 'gpt-4o-mini'})`
    );
  }
});
