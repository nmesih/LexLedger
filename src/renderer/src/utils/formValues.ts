/**
 * Value of an optional text field when updating a record. An emptied field must be
 * sent as null: undefined means "leave unchanged" and would keep the old value.
 */
export const emptyToNull = (value: string): string | null => value.trim() || null
