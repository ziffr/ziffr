-- Which Feed Keys the "Connect your Google Sheet" and "Connect your Excel workbook" pages made (spec 0145; GLOSSARY:
-- Feed Key): a new download ends those, never a key a person made by hand, whatever it is named.
alter table access_keys add column sheet_tool text check (sheet_tool in ('google', 'excel'));
