import type { DatasetRow as Row } from "@/lib/types/types";
import { DatasetRow } from "../DatasetRow/DatasetRow";

export function DatasetTable({ datasets, reload }: { datasets: Row[]; reload: () => Promise<void> }) {
  return (
    <div className="scroll"><table>
      <thead><tr>
        <th>List</th><th>Department</th><th>State</th><th>Entries by state</th><th>Entries</th><th>Companies</th><th>Failure list</th><th>Last run</th><th />
      </tr></thead>
      <tbody>{datasets.map((dataset) => <DatasetRow key={dataset.id} dataset={dataset} reload={reload} />)}</tbody>
    </table></div>
  );
}
