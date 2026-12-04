const formats = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
};

export function organizationDocumentFormat(path) {
  if (typeof path !== 'string') return null;
  const extension = /\.(pdf|docx|txt)$/i.exec(path)?.[1].toLowerCase();
  return extension ? {extension, mime: formats[extension]} : null;
}

export function baseMediaType(type) {
  return type.split(';', 1)[0].trim().toLowerCase();
}
