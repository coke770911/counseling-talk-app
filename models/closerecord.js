'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class CloseRecord extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      CloseRecord.belongsTo(models.CaseRecord, { as: 'refCase' , foreignKey: 'caseId' })
      CloseRecord.belongsTo(models.UserData, { as: 'refkeyinUser' , targetKey: 'account' , foreignKey: 'keyinUser' })
    }
  }
  CloseRecord.init({
    caseId: DataTypes.INTEGER,
    closeReason: DataTypes.INTEGER,
    keyinUser: DataTypes.STRING,
    refTheme: DataTypes.STRING,
    evaluationAnalysis: DataTypes.STRING(4000),
    targetAchievement: DataTypes.STRING(4000),
    processed: DataTypes.STRING(4000),
    futureAdvice: DataTypes.STRING(4000)
  }, {
    paranoid: true,
    sequelize,
    modelName: 'CloseRecord',
  });
  return CloseRecord;
};