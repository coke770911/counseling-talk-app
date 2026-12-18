// @ts-check
'use strict'

/**
 * 個案追蹤頁面（資料由 /api/v1/cases 提供）
 */

const express = require('express')
const { Op } = require('sequelize')
const db = require('../models')
const { SYSTEM_USER_ID } = require('../lib/roles')
const { getPrincipal } = require('../lib/auth/middleware')
const { notFound } = require('../lib/errors')
const { parse, z } = require('../lib/validate')
const { findCaseInScope } = require('./api/v1/cases')

const router = express.Router()

// 個案追蹤清單
router.get('/listview', (req, res) => {
  res.render('caserecord/caserecord_list', { title: '個案追蹤' })
})

// 新增 / 修改個案的 modal 樣板：id = 0 表示依 memberId 新建
router.get('/view', async (req, res) => {
  const q = parse(z.object({
    id: z.coerce.number().int().min(0).default(0),
    memberId: z.coerce.number().int().positive().optional()
  }), req.query)
  const p = getPrincipal(res)

  /** @type {Record<string, unknown>} */
  let CaseData
  if (q.id === 0) {
    if (q.memberId === undefined) throw notFound('缺少個案基本資料編號')
    const member = await db.Member.findByPk(q.memberId)
    if (member === null) throw notFound('找不到個案基本資料')
    CaseData = {
      id: 0,
      memberUid: member.uid,
      memberName: member.name,
      memberSex: member.sex,
      memberDept: member.dept,
      memberGrade: member.grade,
      memberClass: member.class,
      memberIdentity: 1,
      memberSource: 1,
      caseManage: p.account,
      caseAssign: null
    }
  } else {
    CaseData = (await findCaseInScope(p, q.id)).get({ plain: true })
  }

  const [RefIdentityList, RefSourceList, UserList] = await Promise.all([
    db.RefIdentity.findAll({ order: [['id', 'ASC']] }),
    db.RefSource.findAll({ order: [['id', 'ASC']] }),
    db.UserData.findAll({
      attributes: ['id', 'account', 'username', 'isDisabled'],
      include: [{ model: db.UserAuth, attributes: ['id', 'titleName'] }],
      where: { isDisabled: false, id: { [Op.ne]: SYSTEM_USER_ID } }
    })
  ])
  res.render('caserecord/caserecord_detailed', { RefIdentityList, RefSourceList, CaseData, UserList })
})

module.exports = router
