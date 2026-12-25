'use strict'
const { Model, Op } = require('sequelize')

/**
 * 站內通知：每位收件者一筆；保留 90 天（lib/jobs/notifications.js 定期清除）
 * dedupeKey：同一事件只通知一次（例如「晤談紀錄待填」每個行事曆事件只發一次）
 */
module.exports = (sequelize, DataTypes) => {
  class Notification extends Model {
    static associate (models) {
      Notification.belongsTo(models.UserData, { as: 'refUser', foreignKey: 'userId' })
    }
  }
  Notification.init({
    userId: { type: DataTypes.INTEGER, allowNull: false },
    type: { type: DataTypes.STRING(30), allowNull: false },
    title: { type: DataTypes.STRING(200), allowNull: false },
    body: { type: DataTypes.STRING(500), allowNull: true },
    link: { type: DataTypes.STRING(200), allowNull: true },
    dedupeKey: { type: DataTypes.STRING(120), allowNull: true },
    readAt: { type: DataTypes.DATE, allowNull: true },
    // 使用者清除的時間；清除後不再顯示，但保留資料以防重複通知
    clearedAt: { type: DataTypes.DATE, allowNull: true }
  }, {
    sequelize,
    modelName: 'Notification',
    indexes: [
      { fields: ['userId', 'readAt'] },
      { fields: ['createdAt'] },
      { unique: true, fields: ['userId', 'dedupeKey'], where: { dedupeKey: { [Op.ne]: null } } }
    ]
  })
  return Notification
}
