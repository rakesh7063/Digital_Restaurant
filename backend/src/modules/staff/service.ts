import { Injectable, ForbiddenException } from '@nestjs/common';
import { StaffAccounts } from '../auth';
import { Page, paginate, requireChanges } from '../../common/input';
import { StaffRepository } from './repository';
import { NewStaff, EditStaff } from './dto';

function view(row: Awaited<ReturnType<StaffRepository['get']>>) {
  const { id, email, active, roles } = row.user;
  return {
    id,
    email,
    active,
    displayName: row.displayName,
    roles: roles.map((r) => r.role.name),
  };
}
@Injectable()
export class StaffService {
  constructor(
    private repo: StaffRepository,
    private accounts: StaffAccounts,
  ) {}
  async list(tenant: string, page: Page) {
    return paginate((await this.repo.list(tenant, page)).map(view), page);
  }
  async get(tenant: string, id: string) {
    return view(await this.repo.get(tenant, id));
  }
  async create(tenant: string, input: NewStaff) {
    const passwordHash = await this.accounts.hashPassword(input.password);
    return this.repo.transaction(async (tx) => {
      const user = await this.accounts.create(
        tx,
        tenant,
        input.email,
        passwordHash,
        input.role,
      );
      return view(
        await this.repo.create(tx, tenant, user.id, input.displayName),
      );
    });
  }
  async edit(tenant: string, actor: string, id: string, input: EditStaff) {
    if (actor === id) throw new ForbiddenException();
    requireChanges(input);
    const passwordHash = input.password
      ? await this.accounts.hashPassword(input.password)
      : undefined;
    return this.repo.transaction(async (tx) => {
      await this.repo.get(tenant, id, tx);
      await this.accounts.update(tx, tenant, id, {
        active: input.active,
        role: input.role,
        passwordHash,
      });
      if (input.displayName !== undefined)
        await this.repo.rename(tx, tenant, id, input.displayName);
      return view(await this.repo.get(tenant, id, tx));
    });
  }
}
