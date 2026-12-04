export namespace AdminUsersTypes {
  export type Cursor = { at: number; id: string };
  export type Row = { id: string; name: string | null; registeredAt: number; published: boolean | null };
  export type Page = { items: Row[]; next: string | null };
}
