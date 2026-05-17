module.exports = {
    apps: [{
        name: 'starwish',
        script: 'server.js',
        instances: 'max',
        exec_mode: 'cluster',
        env: { NODE_ENV: 'production', PORT: 3000 },
        max_memory_restart: '256M',
        error_file: 'logs/error.log',
        out_file: 'logs/out.log',
        log_date_format: 'YYYY-MM-DD HH:mm:ss Z'
    }]
};
