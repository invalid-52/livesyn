import {
  Document,
  ExternalHyperlink,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  BorderStyle,
} from 'docx'

export async function exportAsDocx(title: string, markdown: string): Promise<Blob> {
  const lines = markdown.split(/\r?\n/)
  const children: Array<Paragraph | Table> = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    // Fenced code block
    const fence = line.match(/^ {0,3}(`{3,}|~{3,})/)
    if (fence) {
      const endFence = new RegExp(`^ {0,3}${fence[1][0]}{${fence[1].length},}\\s*$`)
      const codeLines: string[] = []
      i += 1
      while (i < lines.length && !endFence.test(lines[i])) {
        codeLines.push(lines[i])
        i += 1
      }
      children.push(
        new Paragraph({
          children: codeLines.map(
            (text, index) =>
              new TextRun({
                text: text || ' ',
                break: index > 0 ? 1 : 0,
                font: 'Consolas',
                size: 20,
              })
          ),
          spacing: { before: 120, after: 120 },
        })
      )
      i += 1
      continue
    }

    // Markdown table
    if (
      line.trim().startsWith('|') &&
      i + 1 < lines.length &&
      /^\|[\s:|-]+\|/.test(lines[i + 1].trim())
    ) {
      const tableLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tableLines.push(lines[i].trim())
        i += 1
      }
      const dataRows = tableLines.filter((_, idx) => idx !== 1)
      const rows = dataRows.map((rowLine) => {
        const cells = rowLine
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim())
        return new TableRow({
          children: cells.map(
            (cellText) =>
              new TableCell({
                children: [new Paragraph({ children: parseInlineRuns(cellText) })],
                width: {
                  size: Math.floor(100 / Math.max(1, cells.length)),
                  type: WidthType.PERCENTAGE,
                },
              })
          ),
        })
      })
      if (rows.length > 0) {
        children.push(new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } }))
      }
      continue
    }

    // Headings
    const hMatch = line.match(/^(#{1,4})\s+(.+)$/)
    if (hMatch) {
      const lvl = hMatch[1].length
      const headingMap = {
        1: HeadingLevel.HEADING_1,
        2: HeadingLevel.HEADING_2,
        3: HeadingLevel.HEADING_3,
        4: HeadingLevel.HEADING_4,
      } as const
      children.push(
        new Paragraph({
          heading: headingMap[lvl as 1 | 2 | 3 | 4],
          children: parseInlineRuns(hMatch[2]),
          spacing: { before: 200, after: 100 },
        })
      )
      i += 1
      continue
    }

    // Blockquote
    if (line.startsWith('> ')) {
      children.push(
        new Paragraph({
          children: parseInlineRuns(line.slice(2)),
          indent: { left: 480 },
          border: {
            left: { color: '7863DD', space: 12, style: BorderStyle.SINGLE, size: 18 },
          },
          spacing: { before: 100, after: 100 },
        })
      )
      i += 1
      continue
    }

    // Bullet list
    const listMatch = line.match(/^\s*[-*+]\s+(.+)$/)
    if (listMatch) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          children: parseInlineRuns(listMatch[1]),
        })
      )
      i += 1
      continue
    }

    // Empty line
    if (!line.trim()) {
      i += 1
      continue
    }

    // Standard paragraph
    children.push(
      new Paragraph({
        children: parseInlineRuns(line),
        spacing: { after: 120 },
      })
    )
    i += 1
  }

  const doc = new Document({
    title,
    sections: [{ children: children.length > 0 ? children : [new Paragraph('')] }],
  })
  return Packer.toBlob(doc)
}

function parseInlineRuns(text: string): Array<TextRun | ExternalHyperlink> {
  const runs: Array<TextRun | ExternalHyperlink> = []
  const tokenRe = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g
  let lastIndex = 0
  let m: RegExpExecArray | null

  while ((m = tokenRe.exec(text)) !== null) {
    if (m.index > lastIndex) {
      runs.push(new TextRun(text.slice(lastIndex, m.index)))
    }
    const token = m[0]
    if (token.startsWith('**')) {
      runs.push(new TextRun({ text: token.slice(2, -2), bold: true }))
    } else if (token.startsWith('*')) {
      runs.push(new TextRun({ text: token.slice(1, -1), italics: true }))
    } else if (token.startsWith('`')) {
      runs.push(new TextRun({ text: token.slice(1, -1), font: 'Consolas' }))
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/)
      if (linkMatch) {
        runs.push(
          new ExternalHyperlink({
            link: linkMatch[2],
            children: [new TextRun({ text: linkMatch[1], style: 'Hyperlink' })],
          })
        )
      }
    }
    lastIndex = tokenRe.lastIndex
  }
  if (lastIndex < text.length) {
    runs.push(new TextRun(text.slice(lastIndex)))
  }
  return runs.length > 0 ? runs : [new TextRun('')]
}
