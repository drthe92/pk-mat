/**
 * JSON import (kể cả dynamic import) được Vite xử lý thành module ES.
 * Khai báo `unknown` để tsc không phải suy luận kiểu cho file dữ liệu lớn;
 * nơi dùng tự ép về interface mong đợi.
 */
declare module '*.json' {
  const value: unknown
  export default value
}
