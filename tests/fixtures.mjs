// Số liệu kiểm thử cố định: tách khỏi file danh mục để người dùng thêm dòng tự do.
export const fixtureFiles = [
  'ngay,ma,so_luong,tong_tien,von_nop,ghi_chu\n,LPB,3,96600,100000,Đầu kỳ\n,HPG,5,91500,100000,Đầu kỳ\n,CTG,3,85200,100000,Đầu kỳ\n',
  'ma,gia,cap_nhat\nLPB,31550,\nHPG,18250,\nCTG,27850,\n',
  JSON.stringify({ version: 1, dailyBudget: 100000, sellDeductionRate: .002, repository: 'shirmtry/chung-khoan-100k', companies: {} })
];
