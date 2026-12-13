// Interactive React parts of the Blade website ("islands"): the same components the Next.js website used,
// mounted into <div data-island="Name" data-props='{…}'> placeholders rendered by Blade.
import { createRoot } from "react-dom/client";
import type { ComponentType } from "react";
import { ContactForm } from "@/components/sections/ContactForm";
import { ServiceRequestForm } from "@/components/sections/ServiceRequestForm";
import { HolidayRequestForm } from "@/components/sections/HolidayRequestForm";
import { ForgotForm, LoginForm, NewPasswordForm } from "@/components/manufacturer-auth/AuthForms";
import { RequestAccessForm } from "@/components/customer-auth/RequestAccessForm";

const ISLANDS: Record<string, ComponentType<any>> = { ContactForm, ServiceRequestForm, HolidayRequestForm, LoginForm, ForgotForm, NewPasswordForm, RequestAccessForm };

for (const el of document.querySelectorAll<HTMLElement>("[data-island]")) {
  const Component = ISLANDS[el.dataset.island ?? ""];
  if (!Component) continue;
  const props = JSON.parse(el.dataset.props ?? "{}");
  createRoot(el).render(<Component {...props} />);
}
