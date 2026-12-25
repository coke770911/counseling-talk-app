'use strict'
/**
 * IntakeRequests：其他系統送來的「個別諮商（輔導）預約表」
 * requestId（對方的預約編號）唯一：對方重送時不會重複建立
 * services、topics、tests、preferredTimes 以 JSON 文字存放（見 models/intakerequest.js）
 * 並把新權限 intake.manage（處理學生預約）加給角色 1
 * @type {import('sequelize-cli').Migration}
 */
module.exports = {
  async up (queryInterface, Sequelize) {
    await queryInterface.createTable('IntakeRequests', {
      id: { allowNull: false, autoIncrement: true, primaryKey: true, type: Sequelize.INTEGER },
      requestId: { allowNull: false, type: Sequelize.STRING(50) },
      memberUid: { allowNull: false, type: Sequelize.STRING(50) },
      memberName: { allowNull: false, type: Sequelize.STRING(50) },
      unitName: { allowNull: true, type: Sequelize.STRING(100) },
      mobile: { allowNull: false, type: Sequelize.STRING(30) },
      services: { allowNull: false, type: Sequelize.STRING(200) },
      topics: { allowNull: false, type: Sequelize.STRING(4000) },
      tests: { allowNull: false, type: Sequelize.STRING(4000) },
      preferredTimes: { allowNull: false, type: Sequelize.STRING(1000) },
      status: { allowNull: false, type: Sequelize.STRING(20), defaultValue: 'pending' },
      caseId: { allowNull: true, type: Sequelize.INTEGER },
      calendarId: { allowNull: true, type: Sequelize.INTEGER },
      handledBy: { allowNull: true, type: Sequelize.STRING(50) },
      handledAt: { allowNull: true, type: Sequelize.DATE },
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE }
    })
    await queryInterface.addIndex('IntakeRequests', ['status', 'createdAt'], { name: 'IX_IntakeRequests_status' })
    await queryInterface.addIndex('IntakeRequests', ['requestId'], { name: 'UX_IntakeRequests_requestId', unique: true })
    await queryInterface.sequelize.query(
      "UPDATE [UserAuths] SET [permissions] = [permissions] + ',intake.manage' WHERE [id] = 1 AND ',' + [permissions] + ',' NOT LIKE '%,intake.manage,%'")
  },

  async down (queryInterface) {
    await queryInterface.sequelize.query(
      "UPDATE [UserAuths] SET [permissions] = REPLACE([permissions], ',intake.manage', '')")
    await queryInterface.dropTable('IntakeRequests')
  }
}
