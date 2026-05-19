type CsvPreviewTableProps = {
  csv: string;
};

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let current = "";
  let row: string[] = [];
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];

    if (inQuotes) {
      if (char === '"' && text[index + 1] === '"') {
        current += '"';
        index += 1;
        continue;
      }
      if (char === '"') {
        inQuotes = false;
        continue;
      }
      current += char;
      continue;
    }

    if (char === '"') {
      inQuotes = true;
      continue;
    }
    if (char === ",") {
      row.push(current);
      current = "";
      continue;
    }
    if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") {
        index += 1;
      }
      row.push(current);
      current = "";
      rows.push(row);
      row = [];
      continue;
    }
    current += char;
  }

  if (current.length > 0 || row.length > 0) {
    row.push(current);
    rows.push(row);
  }

  return rows.filter((entry) => entry.some((cell) => cell.length > 0));
}

export function CsvPreviewTable({ csv }: CsvPreviewTableProps) {
  const trimmed = csv.trim();
  if (!trimmed) {
    return <p className="muted">No CSV data yet.</p>;
  }

  const rows = parseCsv(trimmed);
  if (rows.length === 0) {
    return <p className="muted">No CSV data yet.</p>;
  }

  const headers = rows[0];
  const body = rows.slice(1);
  const columnCount = headers.length;

  return (
    <div className="csv-table-wrapper">
      <table className="csv-table">
        <thead>
          <tr>
            {headers.map((header, index) => (
              <th key={`${header}-${index}`}>{header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, rowIndex) => {
            const padded = [...row];
            while (padded.length < columnCount) {
              padded.push("");
            }
            return (
              <tr key={rowIndex}>
                {padded.slice(0, columnCount).map((cell, cellIndex) => (
                  <td key={cellIndex} title={cell}>
                    {cell ? cell : <span className="muted">—</span>}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
