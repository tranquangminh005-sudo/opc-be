const winston = require('winston');
require('winston-daily-rotate-file');

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    winston.format.printf(info => `[${info.timestamp}] ${info.level.toUpperCase()}: ${info.message}`)
  ),
  transports: [
    new winston.transports.DailyRotateFile({ filename: 'logs/opc-server-%DATE%.log', datePattern: 'YYYY-MM-DD', maxSize: '20m' }),
    new winston.transports.Console()
  ]
});

module.exports = logger; // Xuất quyển sổ này ra