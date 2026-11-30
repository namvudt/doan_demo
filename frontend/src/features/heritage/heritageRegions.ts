export const regionLabels = {
  bac: "Miền Bắc",
  trung: "Miền Trung",
  nam: "Miền Nam",
} as const;

export function normalizeSearch(text: string) {
  return text
    .toLocaleLowerCase("vi")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/đ/g, "d")
    .trim();
}

const provincesByRegion = {
  bac: "Bắc Giang, Bắc Kạn, Bắc Ninh, Cao Bằng, Điện Biên, Hà Giang, Hà Nam, Hà Nội, Hải Dương, Hải Phòng, Hòa Bình, Hưng Yên, Lai Châu, Lạng Sơn, Lào Cai, Nam Định, Ninh Bình, Phú Thọ, Quảng Ninh, Sơn La, Thái Bình, Thái Nguyên, Tuyên Quang, Vĩnh Phúc, Yên Bái",
  trung:
    "Bình Định, Bình Thuận, Đà Nẵng, Đắk Lắk, Đắk Nông, Gia Lai, Hà Tĩnh, Huế, Thừa Thiên Huế, Khánh Hòa, Kon Tum, Lâm Đồng, Nghệ An, Ninh Thuận, Phú Yên, Quảng Bình, Quảng Nam, Quảng Ngãi, Quảng Trị, Thanh Hóa",
  nam: "An Giang, Bà Rịa - Vũng Tàu, Bình Dương, Bình Phước, Bạc Liêu, Bến Tre, Cà Mau, Cần Thơ, Đồng Nai, Đồng Tháp, Hậu Giang, Hồ Chí Minh, Kiên Giang, Long An, Sóc Trăng, Tây Ninh, Tiền Giang, Trà Vinh, Vĩnh Long",
};

const provinceRegions = new Map(
  (Object.keys(regionLabels) as Array<keyof typeof regionLabels>).flatMap(
    (region) =>
      provincesByRegion[region]
        .split(", ")
        .map((province) => [normalizeSearch(province), region] as const),
  ),
);

export function heritageRegion(province: string) {
  const name = normalizeSearch(province).replace(
    /^(thanh pho\s+|tinh\s+|tp\.?\s*)/,
    "",
  );
  return provinceRegions.get(name);
}
