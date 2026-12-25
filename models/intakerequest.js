'use strict'
const { Model } = require('sequelize')

/**
 * 學生預約（個別諮商預約表）：其他系統經由 /api/v1/external/intake-requests 送入
 * status：pending 待安排、scheduled 已安排、cancelled 已取消
 */
module.exports = (sequelize, DataTypes) => {
  /**
   * 以 JSON 文字存放的陣列欄位（SQL Server 沒有 JSON 型別）
   * @param {string} field
   * @param {number} length
   */
  const jsonArray = (field, length) => ({
    type: DataTypes.STRING(length),
    allowNull: false,
    defaultValue: '[]',
    get () {
      const raw = this.getDataValue(field)
      return raw === undefined || raw === null || raw === '' ? [] : JSON.parse(raw)
    },
    set (value) { this.setDataValue(field, JSON.stringify(value)) }
  })

  class IntakeRequest extends Model {
    static associate (models) {
      IntakeRequest.belongsTo(models.CaseRecord, { as: 'refCase', foreignKey: 'caseId' })
      IntakeRequest.belongsTo(models.Calendar, { as: 'refEvent', foreignKey: 'calendarId' })
    }
  }
  IntakeRequest.init({
    // 對方系統的預約編號
    requestId: { type: DataTypes.STRING(50), allowNull: false },
    memberUid: { type: DataTypes.STRING(50), allowNull: false },
    memberName: { type: DataTypes.STRING(50), allowNull: false },
    // 班級／單位
    unitName: { type: DataTypes.STRING(100), allowNull: true },
    mobile: { type: DataTypes.STRING(30), allowNull: false },
    // 預約項目、想探討的主題、想嘗試的心理測驗
    services: jsonArray('services', 200),
    topics: jsonArray('topics', 4000),
    tests: jsonArray('tests', 4000),
    // 希望時間：[{ start, end }]，ISO 8601
    preferredTimes: jsonArray('preferredTimes', 1000),
    status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'pending' },
    caseId: { type: DataTypes.INTEGER, allowNull: true },
    calendarId: { type: DataTypes.INTEGER, allowNull: true },
    handledBy: { type: DataTypes.STRING(50), allowNull: true },
    handledAt: { type: DataTypes.DATE, allowNull: true }
  }, {
    sequelize,
    modelName: 'IntakeRequest',
    indexes: [
      { fields: ['status', 'createdAt'] },
      { unique: true, fields: ['requestId'] }
    ]
  })
  return IntakeRequest
}
