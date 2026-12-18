'use strict'
const {
  Model
} = require('sequelize')
module.exports = (sequelize, DataTypes) => {
  class UserAuth extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate (models) {
      UserAuth.hasOne(models.UserData, { foreignKey: 'userauthId' })
      models.UserData.belongsTo(UserAuth, { foreignKey: 'userauthId' })
    }
  }
  UserAuth.init({
    titleName: DataTypes.STRING,
    // 角色說明
    description: DataTypes.STRING(200),
    // 資料範圍：all／managed／assigned（見 lib/access.js）
    dataScope: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'assigned' },
    // 權限項目，逗號分隔（見 lib/access.js）
    permissions: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: '' }
  }, {
    sequelize,
    paranoid: true,
    modelName: 'UserAuth'
  })
  return UserAuth
}
