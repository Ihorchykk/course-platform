// Сценарій варіанта 3: запис студента на курс і відображення в розділі «Мої курси»
import { test, expect } from "@playwright/test";

test("студент записується на курс і бачить його в «Мої курси»", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Вхід" })).toBeVisible();
  await page.getByLabel("Email").fill("a.petrenko@stud.univ.ua");
  await page.getByLabel("Пароль").fill("E2e-Password-2026");
  await page.getByRole("button", { name: "Увійти" }).click();

  await expect(page.getByRole("heading", { name: "Мої курси" })).toBeVisible();
  const myCourses = page.getByTestId("my-courses");
  await expect(myCourses).not.toContainText("OS-203");

  await page.locator('button[data-course="OS-203"]').click();
  await expect(myCourses).toContainText("OS-203");
  await expect(myCourses).toContainText("Операційні системи");

  // після перезавантаження сеанс відновлюється без повторного введення пароля
  await page.reload();
  await expect(page.getByTestId("my-courses")).toContainText("OS-203");
});
