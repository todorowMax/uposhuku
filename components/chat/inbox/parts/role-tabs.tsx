// components/chat/inbox/parts/role-tabs.tsx
//
// Перемикач «Усі · Виконавці · Замовники» над фільтрами списку: з ким переписка. На вкладці ролі число розмов цієї
// групи, де є непрочитане або угода чекає моєї дії. Вміст (фільтри й рядки) стоїть панеллю вибраної вкладки.

import type * as React from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { inRole, type RoleFilter } from "@/lib/chat/role-groups";
import type { ConversationDto } from "@/lib/chat/types";
import { attentionCount, attentionText } from "@/lib/chat/unread";

export namespace RoleTabsTypes {
  export type Props = {
    items: ConversationDto[];
    role: RoleFilter;
    onRole: (role: RoleFilter) => void;
    children: React.ReactNode;
  };
}

const ROLE_TABS: { id: RoleFilter; label: string }[] = [
  { id: "all", label: "Усі" },
  { id: "customer", label: "Виконавці" },
  { id: "performer", label: "Замовники" },
];

export const RoleTabs = ({ items, role, onRole, children }: RoleTabsTypes.Props) => (
  <Tabs value={role} onValueChange={(next) => onRole(next as RoleFilter)} className="inbox-roles">
    <TabsList variant="segmented" aria-label="З ким переписка" className="inbox-roles-list">
      {ROLE_TABS.map((tab) => {
        // «Усі» без позначки: те саме число вже стоїть на кнопці «Повідомлення».
        const group = tab.id === "all" ? [] : inRole(items, tab.id);
        const count = attentionCount(group);
        return (
          <TabsTrigger key={tab.id} value={tab.id}>
            {tab.label}
            {count > 0 && (
              <>
                <span aria-hidden className="inbox-badge">
                  {count}
                </span>
                <span className="sr-only">: {attentionText(group)}</span>
              </>
            )}
          </TabsTrigger>
        );
      })}
    </TabsList>
    {ROLE_TABS.map((tab) => (
      <TabsContent key={tab.id} value={tab.id} className="inbox-role-panel">
        {children}
      </TabsContent>
    ))}
  </Tabs>
);
