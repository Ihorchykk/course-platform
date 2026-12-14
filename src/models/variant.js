// Параметри індивідуального варіанта № 3 (номер у списку групи – 3)
export const VARIANT = 3;

// ЛР1, завдання 2 (табл. 8.1): нове поле курсу і нове поле студента
export const VARIANT_FIELDS = {
  courses: {
    hours: { type: "integer", required: true, min: 30, max: 240 }, // години курсу
  },
  students: {
    scholarship: { type: "boolean", required: true }, // чи отримує стипендію
  },
};

// ЛР3, табл. 3.2: сортування за замовчуванням і фільтр-діапазон
export const DEFAULT_SORT = { enrollments: "-enrolledAt" };
export const RANGE_FILTERS = { enrollments: ["grade"] }; // grade_min, grade_max
