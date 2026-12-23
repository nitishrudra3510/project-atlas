import { expect, test, type Page } from "@playwright/test";

const email = process.env.ATLAS_E2E_EMAIL;
const password = process.env.ATLAS_E2E_PASSWORD;
const invalidEmail = process.env.ATLAS_E2E_INVALID_EMAIL;
const apiBaseUrl = process.env.ATLAS_E2E_API_BASE_URL ?? "http://localhost:3301";
const fixtureCompanyId = process.env.ATLAS_E2E_FIXTURE_COMPANY_ID;
const marker = "Atlas Browser QA 20261221";

if (!email || !password || !invalidEmail || !fixtureCompanyId) {
  throw new Error("Set the isolated synthetic browser-test credentials and fixture company ID.");
}

async function signIn(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("E-mail").fill(email!);
  await page.getByLabel("Password").fill(password!);
  await page.getByRole("button", { name: "Sign in to Project Atlas" }).click();
  await expect(page.getByRole("button", { name: /Account menu for/ })).toBeVisible();
}

async function signOut(page: Page) {
  await page.getByRole("button", { name: /Account menu for/ }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
}

async function createThroughWizard(page: Page, companyName: string) {
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Company overview and details" })).toBeVisible();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Industry classification" })).toBeVisible();
  await page.getByLabel("Primary industry and subcategory").selectOption({ label: "Synthetic Subcategory A" });
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Locations" })).toBeVisible();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Offerings and public contacts" })).toBeVisible();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Research sources and evidence" })).toBeVisible();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Identity and verification" })).toBeVisible();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Review and create" })).toBeVisible();
  await expect(page.locator(".review-grid")).toContainText(companyName);
}

test("login, invalid credentials, protected navigation, API rejection and logout", async ({ page }) => {
  await page.goto("/admin/companies");
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.getByLabel("E-mail").fill(invalidEmail!);
  await page.getByLabel("Password").fill("intentionally-invalid-browser-test-password");
  await page.getByRole("button", { name: "Sign in to Project Atlas" }).click();
  await expect(page.getByText("Invalid e-mail or password")).toBeVisible();

  await page.getByLabel("E-mail").fill(email!);
  await page.getByLabel("Password").fill(password!);
  await page.getByRole("button", { name: "Sign in to Project Atlas" }).click();
  await expect(page.getByRole("button", { name: /Account menu for/ })).toBeVisible();
  await page.goto("/admin/companies");
  await expect(page.getByRole("heading", { name: "Manage companies" })).toBeVisible();

  const unauthorizedUpdate = await page.request.patch(
    `${apiBaseUrl}/api/admin/companies/${fixtureCompanyId}`,
    { data: { display_name: "Unauthorized browser update attempt" } },
  );
  expect(unauthorizedUpdate.status()).toBe(401);

  await signOut(page);
  await page.goto("/admin/companies");
  await expect(page).toHaveURL(/\/admin\/login$/);
});

test("draft retrieval, explicit publish, independent creation, validation and discovery workflows", async ({ page }) => {
  await signIn(page);
  const savedName = `${marker} Saved Draft`;
  const independentName = `${marker} Independent`;
  const publishedName = `${marker} Published`;

  await page.goto("/admin/companies/new");
  await expect(page.getByRole("heading", { name: "Basic company information" })).toBeVisible();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByText("Public company name is required")).toBeVisible();
  await page.getByRole("textbox", { name: "Public company name" }).fill(savedName);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved to PostgreSQL")).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Saved company draft" })).toBeVisible();
  await signOut(page);
  await signIn(page);
  await page.goto("/admin/companies/new");
  await expect(page.getByRole("heading", { name: "Saved company draft" })).toBeVisible();
  await page.getByRole("button", { name: "Resume saved draft" }).click();
  await expect(page.getByRole("textbox", { name: "Public company name" })).toHaveValue(savedName);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Saved company draft" })).toBeVisible();
  await page.getByRole("button", { name: "Start a new company and keep this draft" }).click();
  await expect(page.getByRole("status")).toContainText("saved draft is being kept unchanged");

  await page.getByRole("textbox", { name: "Public company name" }).fill("Atlas Browser Fixture 01");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("region", { name: "Possible duplicate companies" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Basic company information" })).toBeVisible();
  await page.getByRole("button", { name: "Continue as a separate company" }).click();
  await page.getByRole("textbox", { name: "Public company name" }).fill(independentName);
  await createThroughWizard(page, independentName);
  await expect(page.getByRole("checkbox", { name: /Publish this saved draft/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Create company" }).click();
  await expect(page.getByRole("heading", { name: independentName })).toBeVisible();
  const independentId = new URL(page.url()).pathname.split("/").at(-1)!;

  await page.goto("/admin/companies/new");
  await expect(page.getByRole("heading", { name: "Saved company draft" })).toBeVisible();
  await page.getByRole("button", { name: "Resume saved draft" }).click();
  await expect(page.getByRole("textbox", { name: "Public company name" })).toHaveValue(savedName);
  await page.getByRole("textbox", { name: "Public company name" }).fill(publishedName);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved to PostgreSQL")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Saved company draft" })).toBeVisible();
  await page.getByRole("button", { name: "Resume saved draft" }).click();
  await expect(page.getByRole("textbox", { name: "Public company name" })).toHaveValue(publishedName);
  await createThroughWizard(page, publishedName);
  await page.getByRole("checkbox", { name: "Publish this saved draft and remove it only after successful creation" }).check();
  await page.getByRole("button", { name: "Create company" }).click();
  await expect(page.getByRole("heading", { name: publishedName })).toBeVisible();

  await page.goto("/admin/companies/new");
  await expect(page.getByRole("heading", { name: "Basic company information" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Saved company draft" })).toHaveCount(0);

  await page.goto("/companies");
  await expect(page.getByRole("heading", { name: "Company discovery" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Page 2" })).toBeVisible();
  await page.getByRole("button", { name: /^Next/ }).click();
  await expect(page.getByRole("button", { name: "Page 2" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Page 1" }).click();
  await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByRole("checkbox", { name: /Synthetic Industry One/ }).check();
  await page.getByRole("checkbox", { name: /Synthetic Subcategory A/ }).check();
  const search = page.getByRole("searchbox", { name: "Search companies" });
  await search.fill(independentName);
  await search.press("Enter");
  await expect(page.getByRole("link", { name: independentName })).toBeVisible();
  await page.getByRole("link", { name: independentName }).click();
  await expect(page.getByRole("heading", { name: independentName })).toBeVisible();

  await page.goto(`/admin/companies/${independentId}`);
  await expect(page.getByRole("heading", { name: independentName })).toBeVisible();
  await page.getByLabel("Description").fill("Updated from the isolated synthetic browser regression.");
  await page.getByRole("button", { name: "Save details" }).click();
  const confirm = page.getByRole("dialog");
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Company details updated")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Description")).toHaveValue("Updated from the isolated synthetic browser regression.");
});

test("mobile navigation, keyboard focus and labelled form controls", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/companies/new");
  await expect(page.getByRole("heading", { name: "Basic company information" })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  const controls = await page.locator(".company-entry-card input, .company-entry-card select, .company-entry-card textarea").evaluateAll((elements) =>
    elements.map((element) => {
      const control = element as HTMLInputElement;
      return {
        id: control.id,
        name: control.name,
        labelled: Boolean(control.labels?.length || control.getAttribute("aria-label") || control.getAttribute("aria-labelledby")),
      };
    }),
  );
  expect(controls.length).toBeGreaterThan(0);
  expect(controls.every((control) => control.id && control.name && control.labelled)).toBe(true);

  const openNavigation = page.getByRole("button", { name: "Open navigation" });
  await openNavigation.focus();
  await page.keyboard.press("Enter");
  await expect(openNavigation).toHaveAttribute("aria-expanded", "true");
  const navigation = page.getByRole("navigation", { name: "Workspace navigation" });
  await expect(navigation.getByRole("link", { name: "Manage companies" })).toBeVisible();
  await navigation.getByRole("link", { name: "Manage companies" }).click();
  await expect(page.getByRole("heading", { name: "Manage companies" })).toBeVisible();
});