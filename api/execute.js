export default async function handler(req, res) {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] Execute endpoint called with method: ${req.method}`);
    console.log(`[${timestamp}] Request body:`, JSON.stringify(req.body, null, 2));
    console.log(`[${timestamp}] Request headers:`, JSON.stringify(req.headers, null, 2));
    console.log(`[${timestamp}] Request URL:`, req.url);
    console.log(`[${timestamp}] User Agent:`, req.headers['user-agent']);

    // Set CORS headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    // Handle preflight requests
    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    // Only allow POST requests for execution
    if (req.method !== 'POST') {
        return res.status(405).json({ 
            error: 'Method not allowed',
            allowedMethods: ['POST'],
            message: 'Weather execute endpoint only accepts POST requests'
        });
    }

    try {
        const { inArguments } = req.body;
        
        // Log the incoming arguments for debugging
        console.log('Incoming arguments:', JSON.stringify(inArguments, null, 2));

        // Extract data from the first argument (Journey Builder format)
        const contactData = inArguments && inArguments[0] ? inArguments[0] : {};
        
        // Extract contact information
        const email = contactData.emailAddress || contactData.Email || 'unknown@email.com';
        const firstName = contactData.firstName || contactData.FirstName || 'Contact';
        const city = contactData.city || contactData.City || 'London'; // Default city
        
        console.log(`Processing weather check for: ${email}, Name: ${firstName}, City: ${city}`);

        // Get weather data from OpenWeatherMap API
        const OPENWEATHER_API_KEY = process.env.OPENWEATHER_API_KEY;
        
        if (!OPENWEATHER_API_KEY) {
            console.error('OpenWeatherMap API key not configured');
            return res.status(500).json({
                error: 'Weather service not configured',
                message: 'OpenWeatherMap API key missing'
            });
        }

        // Fetch weather data
        const weatherUrl = `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(city)}&appid=${OPENWEATHER_API_KEY}&units=metric`;
        console.log('Fetching weather from:', weatherUrl.replace(OPENWEATHER_API_KEY, 'API_KEY_HIDDEN'));
        
        const weatherResponse = await fetch(weatherUrl);
        const weatherData = await weatherResponse.json();

        if (!weatherResponse.ok) {
            console.error('Weather API error:', weatherData);
            return res.status(400).json({
                error: 'Weather data unavailable',
                message: `Unable to get weather for ${city}`,
                details: weatherData.message || 'Unknown weather API error'
            });
        }

        const temperature = Math.round(weatherData.main.temp);
        const description = weatherData.weather[0].description;
        const cityName = weatherData.name;
        
        console.log(`Weather for ${cityName}: ${temperature}°C, ${description}`);

        // Determine weather category and Journey Builder branch result
        let weatherCategory = 'mild';
        let branchResult = 'Good Weather'; // Default to good weather (matches config.json)
        
        // Classify weather conditions
        if (temperature >= 35 || temperature <= 5) {
            // Extreme temperatures
            weatherCategory = temperature >= 35 ? 'very_hot' : 'very_cold';
            branchResult = 'Adverse Weather';
        } else if (temperature >= 25) {
            weatherCategory = 'hot';
            branchResult = 'Good Weather';
        } else if (temperature <= 10) {
            weatherCategory = 'cold';
            branchResult = 'Good Weather';
        }
        
        // Check for adverse weather conditions in description
        const adverseConditions = ['storm', 'heavy rain', 'thunderstorm', 'severe', 'extreme', 'hurricane', 'tornado'];
        const hasAdverseCondition = adverseConditions.some(condition => 
            description.toLowerCase().includes(condition)
        );
        
        if (hasAdverseCondition) {
            branchResult = 'Adverse Weather';
        }

        // Create the response data that Journey Builder expects
        const responseData = {
            // Contact data to pass through
            email: email,
            firstName: firstName,
            city: cityName,
            
            // Weather data
            temperature: temperature,
            weatherDescription: description,
            weatherCategory: weatherCategory,
            
            // Journey Builder routing decision
            branchResult: branchResult,
            
            // Additional weather details
            humidity: weatherData.main.humidity,
            feelsLike: Math.round(weatherData.main.feels_like),
            windSpeed: weatherData.wind.speed,
            
            // Timestamp
            checkedAt: new Date().toISOString()
        };

        console.log('Sending response:', JSON.stringify(responseData, null, 2));

        // Return success response in Journey Builder RESTDECISION format
        return res.status(200).json({
            // Journey Builder expects branchResult at root level for RESTDECISION
            branchResult: branchResult,
            
            // Additional response data
            success: true,
            message: `Weather check completed for ${email}`,
            
            // Data for debugging and logging
            data: responseData,
            
            // This is what Journey Builder will use for decision splits
            outArguments: [responseData]
        });

    } catch (error) {
        const timestamp = new Date().toISOString();
        console.error(`[${timestamp}] Execute endpoint error:`, error);
        console.error(`[${timestamp}] Error stack:`, error.stack);
        console.error(`[${timestamp}] Request that caused error:`, JSON.stringify(req.body, null, 2));
        
        return res.status(500).json({
            success: false,
            error: 'Internal server error',
            message: error.message,
            timestamp: timestamp,
            // Add branchResult for Journey Builder even in error case
            branchResult: 'Good Weather' // Default to prevent routing issues
        });
    }
}