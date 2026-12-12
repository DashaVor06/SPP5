import { GraphQLError } from 'graphql';

export const MAX_PAGE_SIZE = 100;

export interface PageArgs {
  page?: number | null;
  pageSize?: number | null;
}

export interface PageWindow {
  page: number;
  pageSize: number;
  offset: number;
}

export interface PageInfo {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface Page<T> {
  items: T[];
  pageInfo: PageInfo;
}

export function normalizePage(args: PageArgs, defaultPageSize = 20): PageWindow {
  const page = args.page ?? 1;
  const pageSize = args.pageSize ?? defaultPageSize;
  if (!Number.isInteger(page) || page < 1) {
    throw new GraphQLError('page must be a positive integer', { extensions: { code: 'BAD_USER_INPUT' } });
  }
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
    throw new GraphQLError(`pageSize must be between 1 and ${MAX_PAGE_SIZE}`, {
      extensions: { code: 'BAD_USER_INPUT' },
    });
  }
  return { page, pageSize, offset: (page - 1) * pageSize };
}

export function buildPage<T>(items: T[], window: PageWindow, totalCount: number): Page<T> {
  const totalPages = Math.max(1, Math.ceil(totalCount / window.pageSize));
  return {
    items,
    pageInfo: {
      page: window.page,
      pageSize: window.pageSize,
      totalCount,
      totalPages,
      hasNextPage: window.page < totalPages,
      hasPreviousPage: window.page > 1,
    },
  };
}
