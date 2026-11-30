import { signToken } from './crypto';
import { env } from './env';

export const absoluteUrl = (path: string) => `${env.appUrl}${path}`;

/** Putsarens länk till ett jobb (bud, detaljer, klarmarkering). */
export const invitationLink = (inv: { id: number; tokenSalt: string }) =>
  absoluteUrl(`/j/${signToken('inv', inv.id, inv.tokenSalt)}`);

/** Kundens länk till offerten. */
export const offerLink = (job: { id: number; offerTokenSalt: string | null }) =>
  job.offerTokenSalt ? absoluteUrl(`/o/${signToken('offer', job.id, job.offerTokenSalt)}`) : null;

/** Inbjudan för en ny putsare. */
export const onboardingLink = (invite: { id: number; tokenSalt: string }) =>
  absoluteUrl(`/bli-putsare/${signToken('invite', invite.id, invite.tokenSalt)}`);

export const adminJobLink = (jobId: number) => absoluteUrl(`/admin/jobb/${jobId}`);

export const jobRef = (jobId: number) => `#${jobId}`;
