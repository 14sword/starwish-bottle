/**
 * 星愿瓶 — APM 监控模块
 * 轻量级应用性能监控，无外部依赖
 *
 * 用法:
 *   const apm = require('./tests/server/apm');
 *   apm.recordRequest(method, path, statusCode, durationMs);
 *   apm.recordError(path, error);
 *   apm.getReport(); // 返回当前统计
 */

class APM {
    constructor() {
        this._requests = [];
        this._errors = [];
        this._startTime = Date.now();
        this._windowMs = 5 * 60 * 1000; // 5-minute rolling window
    }

    recordRequest(method, path, statusCode, durationMs) {
        this._requests.push({
            method,
            path,
            status: statusCode,
            duration: durationMs,
            time: Date.now()
        });
        this._cleanup();
    }

    recordError(path, error) {
        this._errors.push({
            path,
            message: error.message || String(error),
            time: Date.now()
        });
        this._cleanup();
    }

    _cleanup() {
        const cutoff = Date.now() - this._windowMs;
        this._requests = this._requests.filter(r => r.time > cutoff);
        this._errors = this._errors.filter(e => e.time > cutoff);
    }

    getReport() {
        this._cleanup();
        const now = Date.now();
        const uptime = Math.floor((now - this._startTime) / 1000);
        const mem = process.memoryUsage();

        // Request stats
        const total = this._requests.length;
        const errors = this._requests.filter(r => r.status >= 400).length;
        const p50 = this._percentile(this._requests.map(r => r.duration), 50);
        const p95 = this._percentile(this._requests.map(r => r.duration), 95);
        const p99 = this._percentile(this._requests.map(r => r.duration), 99);

        // Endpoint breakdown
        const byEndpoint = {};
        this._requests.forEach(r => {
            const key = r.method + ' ' + r.path;
            if (!byEndpoint[key]) byEndpoint[key] = { count: 0, errors: 0, totalDuration: 0 };
            byEndpoint[key].count++;
            byEndpoint[key].totalDuration += r.duration;
            if (r.status >= 400) byEndpoint[key].errors++;
        });

        // Top slow endpoints
        const slowEndpoints = Object.entries(byEndpoint)
            .map(([k, v]) => ({ endpoint: k, avgMs: Math.round(v.totalDuration / v.count), count: v.count }))
            .sort((a, b) => b.avgMs - a.avgMs)
            .slice(0, 5);

        return {
            uptime,
            memory: {
                heapUsed: Math.round(mem.heapUsed / 1024 / 1024) + 'MB',
                heapTotal: Math.round(mem.heapTotal / 1024 / 1024) + 'MB',
                rss: Math.round(mem.rss / 1024 / 1024) + 'MB'
            },
            requests: {
                total,
                errors,
                errorRate: total > 0 ? Math.round(errors / total * 100) + '%' : '0%',
                p50: p50 + 'ms',
                p95: p95 + 'ms',
                p99: p99 + 'ms'
            },
            slowEndpoints,
            recentErrors: this._errors.slice(-5)
        };
    }

    _percentile(arr, p) {
        if (arr.length === 0) return 0;
        const sorted = arr.slice().sort((a, b) => a - b);
        const idx = Math.ceil(sorted.length * p / 100) - 1;
        return sorted[Math.max(0, idx)];
    }

    // Middleware for http.createServer
    middleware() {
        return (req, res) => {
            const start = Date.now();
            const originalEnd = res.end;
            res.end = function(...args) {
                const duration = Date.now() - start;
                const path = req.url.split('?')[0];
                apm.recordRequest(req.method, path, res.statusCode, duration);
                originalEnd.apply(this, args);
            };
        };
    }
}

const apm = new APM();
module.exports = apm;
