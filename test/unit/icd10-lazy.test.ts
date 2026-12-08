import { expect, it } from 'vitest'
import {
  isIcd10Ready,
  searchIcd10,
} from '../../src/core/search/icd10Search'

it('chỉ import module chưa nạp icd10.json (nạp lười)', () => {
  expect(isIcd10Ready()).toBe(false)
  expect(searchIcd10('h10')).toEqual([])
})
