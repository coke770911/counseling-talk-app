'use strict'
const { Model } = require('sequelize')
module.exports = (sequelize, DataTypes) => {
  class RefreshToken extends Model {
    static associate (models) {
      RefreshToken.belongsTo(models.UserData, { as: 'refUser', foreignKey: 'userId' })
    }
  }
  RefreshToken.init({
    userId: { type: DataTypes.INTEGER, allowNull: false },
    tokenHash: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    familyId: { type: DataTypes.STRING(36), allowNull: false },
    expiresAt: { type: DataTypes.DATE, allowNull: false },
    rotatedAt: { type: DataTypes.DATE, allowNull: true },
    revokedAt: { type: DataTypes.DATE, allowNull: true },
    userAgent: { type: DataTypes.STRING(255), allowNull: true }
  }, {
    sequelize,
    modelName: 'RefreshToken'
  })
  return RefreshToken
}
