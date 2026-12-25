'use strict'
const {
  Model
} = require('sequelize')
module.exports = (sequelize, DataTypes) => {
  class UserData extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate (models) {
      
    }
  }
  UserData.init({
    account: DataTypes.STRING(20),
    password: DataTypes.STRING(50),
    username: DataTypes.STRING(20),
    color: DataTypes.STRING(20),
    textColor: DataTypes.STRING(20),
    userauthId: DataTypes.INTEGER,
    tokenVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    isDisabled: DataTypes.BOOLEAN,
    isDisabledName: {
      type: DataTypes.VIRTUAL,
      get () {
        return this.getDataValue('isDisabled') ? '停用' : '啟用'
      }
    },
    updatedLocal: {
      type: DataTypes.VIRTUAL,
      get () {
        return this.getDataValue('updatedAt').toLocaleString()
      }
    }
  }, {
    sequelize,
    paranoid: true,
    modelName: 'UserData'
  })
  return UserData
}
