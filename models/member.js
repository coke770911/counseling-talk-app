'use strict';
const {
  Model
} = require('sequelize');
const { toTaipeiDate, parseBirthday, fullAge } = require('../lib/birthday');
module.exports = (sequelize, DataTypes) => {
  class Member extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      Member.belongsTo(models.UserData, { as: 'refCreator' , targetKey: 'account' , foreignKey: 'creator' })
      Member.belongsTo(models.UserData, { as: 'refEditor' , targetKey: 'account' , foreignKey: 'editor' })
    }
  }
  Member.init({
    uid: { type: DataTypes.STRING, allowNull: false },
    cardId: DataTypes.STRING,
    name: DataTypes.STRING,
    birthday: {
      type: DataTypes.DATE,
      get () {
        // 未填回 null；其餘以台灣時區輸出 YYYY-MM-DD
        const d = parseBirthday(this.getDataValue('birthday'))
        return d === null ? null : toTaipeiDate(d)
      }
    },
    age: {
      type: DataTypes.VIRTUAL,
      get () {
        const d = parseBirthday(this.getDataValue('birthday'))
        return d === null ? null : fullAge(d)
      }
    },
    sex: DataTypes.STRING,
    marry: DataTypes.BOOLEAN,
    dept: DataTypes.STRING,
    grade: DataTypes.STRING,
    class: DataTypes.STRING,
    deptfull: {
      type: DataTypes.VIRTUAL,
      get () {
        return this.getDataValue('dept') + this.getDataValue('grade') + this.getDataValue('class')
      }
    },
    mobile: DataTypes.STRING,
    tel: DataTypes.STRING,
    email: DataTypes.STRING,
    isContact: DataTypes.BOOLEAN,
    address: DataTypes.STRING,
    regaddress: DataTypes.STRING,
    contactName: DataTypes.STRING,
    contactRelation: DataTypes.STRING,
    contactTel: DataTypes.STRING,
    contactPhone: DataTypes.STRING,
    creator: DataTypes.STRING,
    editor: DataTypes.STRING,
    updatedLocal: {
      type: DataTypes.VIRTUAL,
      get () {
        return this.getDataValue('updatedAt').toLocaleString()
      }
    },
  }, {
    sequelize,
    paranoid: true,
    modelName: 'Member',
  });
  return Member;
};