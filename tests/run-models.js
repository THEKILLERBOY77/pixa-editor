// Кроссплатформенный запуск тестов вместе с нейросетями: npm run test:models
process.env.PIXA_MODELS = '1';
const r = require('child_process').spawnSync('npx', ['playwright', 'test', ...process.argv.slice(2)], { stdio: 'inherit', shell: true });
process.exit(r.status);
