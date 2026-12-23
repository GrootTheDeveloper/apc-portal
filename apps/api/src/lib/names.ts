/** "Lê Ngọc Hân" → "Hân", để gọi tên trong thư. */
export const givenName = (fullName: string) => fullName.trim().split(/\s+/).at(-1) ?? fullName

/** "Nguyễn Minh Anh" → "Minh Anh", để nhắc tới một người. */
export const shortName = (fullName: string) => fullName.trim().split(/\s+/).slice(-2).join(' ')
