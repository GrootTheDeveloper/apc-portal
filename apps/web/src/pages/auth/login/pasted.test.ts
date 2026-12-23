import { expect, it } from 'vitest'

import { readMessage } from './pasted'

const PASSWORD = 'aB3de-fghjk-mnpqr-stuv9'

it('dán cả tin nhắn Zalo: lấy đúng mật khẩu tạm và email', () => {
  const text = `Chào bạn Hân, tài khoản APC Portal của bạn đã sẵn sàng.\nBạn vào https://apc.example/login, đăng nhập bằng email han.le@st.umt.edu.vn và mật khẩu tạm ${PASSWORD}.\nMật khẩu dùng được trong 72 giờ nhé.`
  const found = { password: PASSWORD, email: 'han.le@st.umt.edu.vn' }
  expect(readMessage(text)).toEqual(found)
  // Ô nhập một dòng bỏ hết dấu xuống dòng.
  expect(readMessage(text.replaceAll('\n', ''))).toEqual(found)
})

it('dán thừa dấu cách hay dấu chấm cuối câu thì bỏ phần thừa', () => {
  for (const text of [` ${PASSWORD}`, `${PASSWORD} `, `${PASSWORD}.`]) expect(readMessage(text)).toEqual({ password: PASSWORD, email: undefined })
})

it('CLB sửa mẫu tin, viết sát dấu hai chấm hay để trong ngoặc kép, vẫn tách được', () => {
  const found = { password: PASSWORD, email: 'han.le@st.umt.edu.vn' }
  for (const text of [`Email:han.le@st.umt.edu.vn Mật khẩu:${PASSWORD}`, `Đăng nhập bằng "han.le@st.umt.edu.vn", mật khẩu "${PASSWORD}" nhé`]) expect(readMessage(text)).toEqual(found)
})

it('mật khẩu tự đặt thì giữ nguyên', () => {
  for (const text of [PASSWORD, `${PASSWORD}-Blue7`, `${PASSWORD}-Blue7 x`, 'con mèo thích ngủ trưa', ' có dấu cách ', '']) expect(readMessage(text)).toBeNull()
})
