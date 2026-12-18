const config = require('./config');

const sql = config.db.trusted ? require('mssql/msnodesqlv8') : require('mssql');
const connectionConfig = config.db.trusted
  ? {
      connectionString: `Driver={${config.db.odbcDriver}};Server=${config.db.server};Database=${config.db.database};Trusted_Connection=Yes;TrustServerCertificate=Yes;`,
      driver: 'msnodesqlv8',
    }
  : {
      user: config.db.user,
      password: config.db.password,
      server: config.db.server,
      database: config.db.database,
      options: {
        encrypt: config.db.encrypt,
        trustServerCertificate: config.db.trustServerCertificate,
      },
    };

const pool = new sql.ConnectionPool(connectionConfig);
const poolConnect = pool.connect();

module.exports = { sql, pool, poolConnect };