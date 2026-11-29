module.exports = {
  apps: [
    {
      name: 'burnhubs',
      script: 'server.js',
      cwd: '/var/www/burnhubs',
      instances: 1,
      exec_mode: 'fork',
      env: {
        PORT: 3015,
        NODE_ENV: 'production',
        SESSION_SECRET: 'burnhubs-prod-session-secret-change-me',
      },
      max_memory_restart: '300M',
      error_file: '/var/www/burnhubs/logs/pm2-error.log',
      out_file: '/var/www/burnhubs/logs/pm2-out.log',
      merge_logs: true,
    },
  ],
};
