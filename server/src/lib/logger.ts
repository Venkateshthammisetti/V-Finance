/**
 * Minimal structured logger. It only ever receives fields we choose explicitly —
 * never request bodies, headers, tokens or amounts — so nothing sensitive reaches logs.
 */
type Level = 'debug' | 'info' | 'warn' | 'error';
type Fields = Record<string, string | number | boolean | null | undefined>;

const silent = process.env.NODE_ENV === 'test';

function write(level: Level, message: string, fields: Fields = {}): void {
  if (silent) return;
  const line = JSON.stringify({ level, time: new Date().toISOString(), message, ...fields });
  if (level === 'error' || level === 'warn') console.error(line);
  else console.log(line);
}

export const logger = {
  debug: (message: string, fields?: Fields) => write('debug', message, fields),
  info: (message: string, fields?: Fields) => write('info', message, fields),
  warn: (message: string, fields?: Fields) => write('warn', message, fields),
  error: (message: string, fields?: Fields) => write('error', message, fields),
};
