// PM2 (without Docker):  npm run build && pm2 start deploy/ecosystem.config.js && pm2 save && pm2 startup
module.exports = {
  apps: [{
    name: 'dnh-lab-portal',
    cwd: __dirname + '/../server',
    script: 'src/index.js',
    instances: 1,            // complaint ID counter & rate limiter are safe; raise if needed
    exec_mode: 'fork',
    env: { NODE_ENV: 'production' },
    max_memory_restart: '400M',
    kill_timeout: 10000,
    time: true,
  }],
};
