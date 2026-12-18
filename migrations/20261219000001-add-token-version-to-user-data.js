'use strict'
/**
 * UserData 新增 tokenVersion：停用帳號、改權限、改密碼時 +1，
 * 讓該使用者既有的 refresh token 全部失效（JWT 撤銷機制）。
 * @type {import('sequelize-cli').Migration}
 */
module.exports = {
  async up (queryInterface, Sequelize) {
    await queryInterface.addColumn('UserData', 'tokenVersion', {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 0
    })
  },
  async down (queryInterface) {
    await queryInterface.removeColumn('UserData', 'tokenVersion')
  }
}
