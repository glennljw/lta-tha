// Runs in every test file before the app is imported: point the app at the test database.
const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error('TEST_DATABASE_URL is required to run the tests');
process.env.DATABASE_URL = url;
