'use strict'
const { Model } = require('sequelize')

/**
 * 操作紀錄：登入登出、資料異動、系統設定異動、查看敏感資料與匯出
 * 修改只記欄位名稱，不存資料內容；保留 3 年（lib/jobs/notifications.js 定期清除）
 * 只新增不修改（沒有 updatedAt）
 */
module.exports = (sequelize, DataTypes) => {
  class AuditLog extends Model {}
  AuditLog.init({
    userId: { type: DataTypes.INTEGER, allowNull: true },
    account: { type: DataTypes.STRING(50), allowNull: true },
    username: { type: DataTypes.STRING(50), allowNull: true },
    action: { type: DataTypes.STRING(20), allowNull: false },
    resource: { type: DataTypes.STRING(30), allowNull: false },
    resourceId: { type: DataTypes.STRING(50), allowNull: true },
    summary: { type: DataTypes.STRING(500), allowNull: true },
    ip: { type: DataTypes.STRING(45), allowNull: true },
    userAgent: { type: DataTypes.STRING(200), allowNull: true }
  }, {
    sequelize,
    modelName: 'AuditLog',
    updatedAt: false,
    indexes: [
      { fields: ['createdAt'] },
      { fields: ['account', 'createdAt'] },
      { fields: ['resource', 'resourceId'] }
    ]
  })
  return AuditLog
}
