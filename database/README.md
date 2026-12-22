# SQL Server database

Microsoft SQL Server is the application database. Numbered scripts in
`migrations/` define the schema and initial data. Apply the scripts in order to
a new database using `sqlcmd -b`, and record the applied versions before
deploying later changes. The application account requires read and write access
to CMS data. Apply migrations with a separate account that can change the schema.

The schema contains users, content, roles, permissions, categories, tags, and
four junction tables. Foreign keys and composite primary keys preserve
relationships. Email and slug are unique. Published content must have a
publication date and a nonblank body. A trigger updates the modification
timestamp, and the public view filters to published records.

Public search matches a literal substring in the Unicode title or body and
prioritizes title matches. Persian text is supported without morphological
analysis or character normalization. The initial Admin and Author roles are
seeded with the documented permissions. The administrator account is created
separately through the API command line.

Run `tests/validation.sql` against a disposable SQL Server database with all
migrations applied. The tests roll back their fixtures. Historical source SQL
for both database engines remains in `archive/`.
