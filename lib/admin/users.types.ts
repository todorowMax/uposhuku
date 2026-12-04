export namespace AdminUsersTypes {
  export type Cursor = { at: number; id: string };
  export type State = "published" | "unpublished" | "hidden";
  export type Filter = "all" | State;
  export type Row = { id: string; name: string | null; registeredAt: number; published: boolean | null; hidden: boolean; hiddenReason: string | null };
  export type Page = { items: Row[]; next: string | null };
  export type Query = { filter: Filter; q: string };
}
