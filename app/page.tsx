import { JarvisWorkstation } from '@/components/JarvisWorkstation';
import { getAgentBackendsWithStatus } from '@/lib/agent-runner';
import { taskStore } from '@/lib/task-store';
import { listWorkspaceFiles } from '@/lib/workspace';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const workspaceFiles = await listWorkspaceFiles();

  return (
    <JarvisWorkstation
      initialData={{
        hosts: taskStore.listHosts(),
        agents: getAgentBackendsWithStatus(),
        tasks: taskStore.listTasks(),
        activeHostId: taskStore.activeHostId,
        activeAgentId: taskStore.activeAgentId,
        safetyPolicy: taskStore.safetyPolicy,
        workspaceFiles,
      }}
    />
  );
}
