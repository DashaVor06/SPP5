import type { SqlParam } from './database';

/** Динамическое построение WHERE с параметрами (защита от SQL-инъекций). */
export class WhereBuilder {
  private readonly clauses: string[] = [];
  readonly params: SqlParam[] = [];

  add(clause: string, ...params: SqlParam[]): this {
    this.clauses.push(clause);
    this.params.push(...params);
    return this;
  }

  addIf(condition: unknown, clause: string, ...params: SqlParam[]): this {
    return condition === undefined || condition === null || condition === false ? this : this.add(clause, ...params);
  }

  in(column: string, values: readonly SqlParam[] | null | undefined): this {
    if (!values || values.length === 0) return this;
    return this.add(`${column} IN (${values.map(() => '?').join(', ')})`, ...values);
  }

  toSql(): string {
    return this.clauses.length === 0 ? '' : `WHERE ${this.clauses.join(' AND ')}`;
  }
}
