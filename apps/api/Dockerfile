FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY Cms.Api.csproj ./
RUN dotnet restore Cms.Api.csproj
COPY . ./
RUN dotnet publish Cms.Api.csproj --configuration Release --no-restore --output /app

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app ./
USER $APP_UID
ENTRYPOINT ["dotnet", "Cms.Api.dll"]
CMD ["--urls", "http://0.0.0.0:10000"]
