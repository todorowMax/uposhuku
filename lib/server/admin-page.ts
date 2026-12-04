// Сторінки спрямовують допущеного користувача на перевірку фактора; API продовжують відповідати 404.
import { notFound, redirect } from "next/navigation";
import { getAdmin, getAdminIdentity } from "./admin";

export const requireAdminPage = async () => {
  const admin = await getAdmin();
  if (admin) return admin;
  if (await getAdminIdentity()) redirect("/admin-verify");
  notFound();
};
