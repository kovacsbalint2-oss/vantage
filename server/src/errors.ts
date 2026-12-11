import type { Conflict, Rec } from '@vantage/shared';

/** an error the API turns into its status code and message */
export class WriteError extends Error {
  constructor(
    public status: number,
    msg: string,
    public conflicts?: Conflict[],
    public current?: Rec & Record<string, unknown>,
  ) {
    super(msg);
  }
}
