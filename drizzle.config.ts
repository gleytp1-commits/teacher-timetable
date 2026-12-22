import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './src/desktop/db/schema.ts',
  out: './drizzle',
  dialect: 'sqlite',
  dbCredentials: {
    url: './teacher-timetable.db',
  },
});
