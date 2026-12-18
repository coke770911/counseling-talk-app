'use strict'

// 先載入 .env，NODE_ENV 與資料庫設定才讀得到
require('dotenv').config({ quiet: true })

const fs = require('fs')
const path = require('path')
const Sequelize = require('sequelize')
const process = require('process')
const basename = path.basename(__filename)
const env = process.env.NODE_ENV || 'development'
// 連線設定來自 .env（lib/dbConfig.js）；測試時可用 SEQUELIZE_CONFIG 指定 JSON 設定檔
const config = process.env.SEQUELIZE_CONFIG
  ? require(process.env.SEQUELIZE_CONFIG)[env]
  : require('../lib/dbConfig')[env]
if (config === undefined) throw new Error(`找不到 NODE_ENV=${env} 的資料庫設定`)
const db = {}

let sequelize
if (config.use_env_variable) {
  sequelize = new Sequelize(process.env[config.use_env_variable], config)
} else {
  sequelize = new Sequelize(config.database, config.username, config.password, config)
}

fs
  .readdirSync(__dirname)
  .filter(file => {
    return (
      file.indexOf('.') !== 0 &&
      file !== basename &&
      file.slice(-3) === '.js' &&
      file.indexOf('.test.js') === -1 &&
      file !== 'types.js'
    )
  })
  .forEach(file => {
    const model = require(path.join(__dirname, file))(sequelize, Sequelize.DataTypes)
    db[model.name] = model
  })

Object.keys(db).forEach(modelName => {
  if (db[modelName].associate) {
    db[modelName].associate(db)
  }
})

db.sequelize = sequelize
db.Sequelize = Sequelize

const typedDb = /** @type {import('./types').DB} */ (/** @type {unknown} */ (db))
module.exports = typedDb
