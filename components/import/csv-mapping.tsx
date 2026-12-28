"use client";
import { Button } from '@/components/ui/button';
export interface CsvPreview {
  format: string;
  totalRows: number;
  columns: string[];
  suggestedMapping: Record<string, string | null>;
  sampleRows: Record<string, string>[];
}

export function CsvMapping({ preview, fileName, mapping, onChangeFile, onMappingChange }: {
  preview: CsvPreview; fileName?: string; mapping: Record<string, string | null>;
  onChangeFile: () => void; onMappingChange: (field: string, value: string | null) => void;
}) {
  return <>
        <div className="bg-white dark:bg-gray-800 rounded-lg p-6 mb-6">
          <div className="flex justify-between items-center mb-4">
            <div>
              <p className="font-medium">{fileName}</p>
              <p className="text-sm text-gray-500">
                {preview.totalRows} rows • {preview.format} format detected
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={onChangeFile}
            >
              Change file
            </Button>
          </div>

          <h3 className="font-medium mb-3">Column Mapping</h3>

          <div className="space-y-3">
            {[
              "title",
              "author",
              "isbn",
              "seriesName",
              "publisher",
              "publicationYear",
            ].map((field) => (
              <div key={field} className="flex items-center gap-4">
                <label className="w-32 text-sm text-gray-600 capitalize">
                  {field.replace(/([A-Z])/g, " $1")}
                  {(field === "title" || field === "author") && " *"}
                </label>
                <select
                  value={mapping[field] || ""}
                  onChange={(event) =>
                    onMappingChange(field, event.target.value || null)
                  }
                  className="flex-1 rounded-lg border border-gray-300 dark:border-gray-600 px-3 py-2 bg-white dark:bg-gray-800"
                >
                  <option value="">-- Not mapped --</option>
                  {preview.columns.map((column) => (
                    <option key={column} value={column}>
                      {column}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-lg p-6 mb-6">
          <h3 className="font-medium mb-3">Preview</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b dark:border-gray-700">
                  <th className="text-left py-2">Title</th>
                  <th className="text-left py-2">Author</th>
                </tr>
              </thead>
              <tbody>
                {preview.sampleRows.slice(0, 3).map((row, index) => (
                  <tr key={index} className="border-b dark:border-gray-700">
                    <td className="py-2">
                      {mapping.title ? row[mapping.title] : "-"}
                    </td>
                    <td className="py-2">
                      {mapping.author ? row[mapping.author] : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

  </>;
}
