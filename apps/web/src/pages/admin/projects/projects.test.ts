import { describe, expect, it } from 'vitest'

import { countWord, ordinalWord } from '../../../lib/project'
import { addTechnologies, dayInput, EMPTY_PROJECT, fromDayInput, memberTime, missingOperations, namesText, type Operations, projectChanges } from './projects'

const operations: Operations = { repository: null, host: null, keeper: null, backupKeeper: null, domainExpiresAt: null, backupNote: null, setupGuideUrl: null }
const keys = (project: Parameters<typeof missingOperations>[0]) => missingOperations(project, (name) => name).map((item) => item.key)

describe('phần web của dự án', () => {
  it('kể đúng những chỗ khác bản khách đang xem, bỏ qua khoảng trắng thừa', () => {
    const live = { ...EMPTY_PROJECT, title: 'UMTOJ', features: [{ title: 'Đề bài', text: '' }] }
    expect(projectChanges({ ...live, title: 'UMTOJ ', projectUrl: '' }, live)).toEqual([])
    expect(projectChanges({ ...live, stageNote: 'Mở cửa tháng 1', features: [] }, live)).toEqual([{ title: 'Dự án có gì' }, { title: 'Tình trạng' }])
  })

  it('dấu phẩy tách công nghệ, không thêm trùng', () => {
    expect(addTechnologies(['React'], 'react, Docker,  ,Go')).toEqual(['React', 'Docker', 'Go'])
  })

  it('câu đếm tên', () => {
    expect([namesText(4, 3), namesText(9, 9), namesText(1, 1), namesText(2, 0), namesText(0, 0)]).toEqual([
      'Web hiện tên 3 bạn, 1 bạn không muốn hiện',
      'Web hiện tên cả 9 bạn',
      'Web hiện tên bạn này',
      'Web chưa hiện tên bạn nào, 2 bạn không muốn hiện',
      'Chưa có bạn nào trong nhóm',
    ])
    expect([countWord(9), countWord(12), ordinalWord(1), ordinalWord(4), ordinalWord(10)]).toEqual(['chín', '12', 'nhất', 'tư', 'mười'])
  })
})

describe('phần nội bộ', () => {
  it('ngày giữ đúng theo giờ Việt Nam khi đi vòng qua ô nhập', () => {
    expect(fromDayInput('2027-03-27')).toBe('2027-03-26T17:00:00.000Z')
    expect(dayInput('2027-03-26T17:00:00.000Z')).toBe('2027-03-27')
    expect(fromDayInput('')).toBeNull()
  })

  it('thời gian ở trong nhóm', () => {
    const since = '2025-09-10T00:00:00.000Z'
    expect(memberTime({ isAlumnus: true, since, leftAt: null })).toBe('cựu thành viên, từ 09/2025')
    expect(memberTime({ isAlumnus: false, since, leftAt: '2026-10-10T00:00:00.000Z' })).toBe('09/2025 tới 10/2026')
    expect(memberTime({ isAlumnus: false, since: null, leftAt: null })).toBe('')
  })

  it('dự án chưa chạy chỉ cần kho mã nguồn; đang chạy thì cần người giữ, người thay và hướng dẫn', () => {
    expect(keys({ stage: 'BUILDING', operations })).toEqual(['repository'])
    expect(keys({ stage: 'RUNNING', operations })).toEqual(['repository', 'host', 'keeperId', 'backupKeeperId', 'setupGuideUrl'])
    const keeper = { id: 'a', fullName: 'Hồ Gia Long', cohort: null }
    expect(missingOperations({ stage: 'RUNNING', operations: { ...operations, repository: 'x', host: 'x', keeper } }, () => 'Gia Long')[0]!.label).toBe('Người phụ trách máy chủ thay Gia Long')
  })
})
